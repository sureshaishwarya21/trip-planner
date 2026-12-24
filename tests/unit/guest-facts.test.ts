import { describe, expect, it } from "vitest";
import { backfillDraft, factsFromText } from "@/lib/guest/facts";
import { parseRoughBalance } from "@/lib/points/balance";

describe("guest draft backstop", () => {
  it("reads group size, season and flexible dates from plain messages", () => {
    expect(factsFromText("where should I go with 15 people for spring break")).toEqual({ group_size: 15, season: "spring break" });
    expect(factsFromText("want to do a long weekend in sept somewhere warm, dates flexible, 6 of us")).toEqual({ group_size: 6, season: "September", dates_fixed: false });
    expect(factsFromText("what do we do in Kauai with 10")).toEqual({ group_size: 10 });
    expect(factsFromText("weekend trip under $300 each for 8 people from DC")).toEqual({ group_size: 8 });
    expect(factsFromText("we're going to paris in may")).toEqual({ season: "May" });
  });

  it("ignores money, days and lone numbers", () => {
    expect(factsFromText("budget is $1500 for 4 nights")).toEqual({});
    expect(factsFromText("may I bring my dog")).toEqual({});
    expect(factsFromText("we need 3 bedrooms")).toEqual({});
  });

  it("never overwrites what the model saved", () => {
    expect(backfillDraft({ group_size: 12, season: "summer" }, "15 people for spring break")).toEqual({ group_size: 12, season: "summer" });
    expect(backfillDraft({ start_date: "2027-03-10" }, "15 people for spring break")).toEqual({ start_date: "2027-03-10", group_size: 15 });
  });
});

describe("rough balances", () => {
  it("reads the ways people type them", () => {
    expect(parseRoughBalance("about 80,000")).toBe(80000);
    expect(parseRoughBalance("80k")).toBe(80000);
    expect(parseRoughBalance("~ 123,456 points")).toBe(123000);
    expect(parseRoughBalance("1.2m")).toBe(1200000);
    expect(parseRoughBalance("4500")).toBe(4500);
    expect(parseRoughBalance("lots")).toBeNull();
    expect(parseRoughBalance("-5")).toBeNull();
  });
});
