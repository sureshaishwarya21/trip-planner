import { describe, expect, it } from "vitest";
import { consentDates, consentIntro, consentNudge, MissingOrganizerName } from "@/lib/agent/templates";
import { APP_NAME } from "@/lib/config";

const cabin = { firstName: "Sam Rivera", organizer: "Priya Shah", tripName: "Tahoe cabin trip", startDate: "2027-01-29", endDate: "2027-01-31", now: new Date("2027-01-05T18:00:00Z") };

describe("consent texts", () => {
  it("renders the approved intro and nudge for the cabin trip", () => {
    expect(consentIntro(cabin)).toBe(
      `Hi Sam, it's ${APP_NAME}. Priya added you to the Tahoe cabin trip (Jan 29 to 31) and asked me to help plan it. Reply YES if you're in and I'll ask a few quick questions right here. Reply STOP and I won't text you again.`,
    );
    expect(consentNudge(cabin)).toBe("Hi Sam, Priya's Tahoe cabin trip is Jan 29 to 31. Reply YES if you're in, MAYBE, or NO if you can't make it. Reply STOP and I won't text you again.");
  });

  it("keeps the year for a trip in another year, and copes with no name, no dates, or a name starting with 'the'", () => {
    expect(consentDates("2027-12-30", "2028-01-02", cabin.now)).toBe("Dec 30, 2027 to Jan 2, 2028");
    expect(consentDates("2027-01-30", "2027-02-01", new Date("2026-12-20T00:00:00Z"))).toBe("Jan 30 to Feb 1, 2027");
    const bare = { ...cabin, firstName: null, tripName: "The Big Weekend", startDate: null, endDate: null };
    expect(consentIntro(bare)).toMatch(/^Hi, it's .+\. Priya added you to the Big Weekend and asked me/);
    expect(consentNudge(bare)).toMatch(/^Hi, Priya's Big Weekend is coming up\. Reply YES/);
  });
  it("refuses to render without the organizer's name, rather than saying Someone or Your organizer", () => {
    expect(() => consentIntro({ ...cabin, organizer: "" })).toThrow(MissingOrganizerName);
    expect(() => consentNudge({ ...cabin, organizer: "  " })).toThrow(MissingOrganizerName);
  });
});
