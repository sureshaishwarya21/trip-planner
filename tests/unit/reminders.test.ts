import { describe, expect, it } from "vitest";
import { dueSoon, needs, paidCheckText, passportValidUntil, reminderText, stageFor, type PersonState, type TripState } from "@/lib/reminders/plan";
import { localNow, okToText, recipientTimeZone, timeZoneForPhone } from "@/lib/reminders/time-zone";

const person: PersonState = { rsvp: "in", datesGiven: false, flightBooked: false, owes: ["$260.00 to Olive"] };
const trip: TripState = { name: "Tahoe cabin", datesLocked: true, international: false, endDate: "2027-01-31" };

describe("quiet hours", () => {
  it("finds time zones by area code, and prefers the profile's", () => {
    expect(timeZoneForPhone("+14155550100")).toBe("America/Los_Angeles");
    expect(timeZoneForPhone("+12125550100")).toBe("America/New_York");
    expect(timeZoneForPhone("+18085550100")).toBe("Pacific/Honolulu");
    expect(timeZoneForPhone("+447700900123")).toBeNull();
    expect(recipientTimeZone({ timeZone: "Europe/London", phone: "+14155550100" })).toBe("Europe/London");
    expect(recipientTimeZone({ timeZone: "Not/AZone", phone: "+13125550100" })).toBe("America/Chicago");
    expect(recipientTimeZone({ phone: "+447700900123" }, "America/Denver")).toBe("America/Denver");
    expect(recipientTimeZone({})).toBe("America/Los_Angeles");
  });
  it("texts only from 9am to 8pm local", () => {
    // 19:17 UTC, when the daily job runs: 11:17 in California, 9:17 in Hawaii, 14:17 in New York.
    const run = new Date("2027-01-20T19:17:00Z");
    expect(okToText(run, "America/Los_Angeles")).toBe(true);
    expect(okToText(run, "Pacific/Honolulu")).toBe(true);
    expect(okToText(run, "America/New_York")).toBe(true);
    expect(okToText(run, "Europe/Berlin")).toBe(false);
    expect(okToText(new Date("2027-01-20T16:00:00Z"), "America/Los_Angeles")).toBe(false);
    expect(localNow(new Date("2027-01-21T04:30:00Z"), "America/Los_Angeles")).toEqual({ hour: 20, date: "2027-01-20" });
  });
});

describe("reminder plan", () => {
  it("sends three days before and on the day", () => {
    expect(stageFor("2027-01-12", "2027-01-15")).toBe("soon");
    expect(stageFor("2027-01-14", "2027-01-15")).toBe("soon");
    expect(stageFor("2027-01-15", "2027-01-15")).toBe("due");
    expect(stageFor("2027-01-11", "2027-01-15")).toBeNull();
    expect(stageFor("2027-01-16", "2027-01-15")).toBeNull();
  });
  it("skips people who are out or already done, and passports unless international", () => {
    expect(needs("pay", person, trip)).toBe(true);
    expect(needs("pay", { ...person, owes: [] }, trip)).toBe(false);
    expect(needs("flight", { ...person, flightBooked: true }, trip)).toBe(false);
    expect(needs("vote", person, trip)).toBe(false);
    expect(needs("vote", person, { ...trip, datesLocked: false })).toBe(true);
    expect(needs("passport", person, trip)).toBe(false);
    expect(needs("passport", person, { ...trip, international: true })).toBe(true);
    expect(needs("flight", { ...person, rsvp: "out" }, trip)).toBe(false);
  });
  it("words each reminder with the trip, the date and STOP", () => {
    expect(reminderText("Quorum", "pay", "soon", "2027-01-15", person, trip)).toBe(
      "Reminder from Quorum: please settle up for Tahoe cabin by Fri, Jan 15. You owe $260.00 to Olive. Reply PAID once you've paid. Reply STOP to stop texts.",
    );
    expect(reminderText("Quorum", "flight", "due", "2027-01-15", person, trip)).toBe(
      "Reminder from Quorum: please book your flight for Tahoe cabin today. Reply BOOKED once you have. Reply STOP to stop texts.",
    );
    expect(passportValidUntil("2027-01-31")).toBe("2027-07-31");
    expect(reminderText("Quorum", "passport", "soon", "2026-12-28", person, { ...trip, international: true })).toContain("valid until at least Sat, Jul 31");
    expect(paidCheckText("Quorum", "Tahoe cabin", "Olive", "$260.00")).toBe("Quick check from Quorum: did you pay Olive $260.00 for Tahoe cabin? Reply PAID or NOT YET.");
  });
  it("lists the viewer's open deadlines for the web card", () => {
    const items = dueSoon("2027-01-13", [
      { kind: "flight", dueDate: "2027-01-15" },
      { kind: "pay", dueDate: "2027-01-25" },
      { kind: "vote", dueDate: "2027-01-14" },
      { kind: "passport", dueDate: "2027-03-01" },
    ], person, trip);
    expect(items).toEqual([
      { kind: "flight", due: "2027-01-15", label: "Book your flight", stage: "soon" },
      { kind: "pay", due: "2027-01-25", label: "Settle up: you owe $260.00 to Olive", stage: "later" },
    ]);
  });
});
