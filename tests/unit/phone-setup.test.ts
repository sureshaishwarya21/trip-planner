import { describe, expect, it } from "vitest";
import { maskPhone, normalizePhone } from "@/lib/phone";
import { missingSetupFields } from "@/lib/setup/fields";

describe("normalizePhone", () => {
  it("turns common formats into E.164", () => {
    expect(normalizePhone("(415) 555-0100")).toBe("+14155550100");
    expect(normalizePhone("1 415 555 0100")).toBe("+14155550100");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normalizePhone("555-0100")).toBeNull();
    expect(normalizePhone("+0123")).toBeNull();
    expect(maskPhone("+14155550100")).toBe("+1 ••• ••• 0100");
  });
});

describe("missingSetupFields", () => {
  it("lists what the chat still needs, in order", () => {
    expect(missingSetupFields({})).toEqual(["display_name", "home_airports", "dietary", "activities", "paying_for"]);
    expect(missingSetupFields({ display_name: "Max", home_airports: ["SFO"], dietary: [], activities: [], paying_for: "self_plus" })).toEqual(["paying_for_names"]);
    expect(missingSetupFields({ display_name: "Max", home_airports: ["SFO"], dietary: [], activities: [], paying_for: "self" })).toEqual([]);
  });
});
