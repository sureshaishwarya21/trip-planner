import { describe, expect, it } from "vitest";
import { FIELD_SCHEMAS, FIELD_TABLE, cardSchema, containsIdNumber, isProfileComplete, loyaltySchema } from "@/lib/profile/fields";
import { COUNTRIES } from "@/lib/profile/options";

describe("ID number guard", () => {
  it.each(["4111 1111 1111 1111", "passport 123456789", "X12345678", "AB1234567", "member 1234-5678-90"])("flags %j", (t) => {
    expect(containsIdNumber(t)).toBe(true);
  });
  it.each(["Need a Schengen visa", "B1/B2 visa valid to 2029", "Call me after 5pm", "Allergic to 2 things"])("allows %j", (t) => {
    expect(containsIdNumber(t)).toBe(false);
  });
});

describe("field schemas", () => {
  it("trims names and requires one", () => {
    expect(FIELD_SCHEMAS.display_name.parse("  Max  ")).toBe("Max");
    expect(FIELD_SCHEMAS.display_name.safeParse("  ").success).toBe(false);
  });

  it("uppercases and dedupes airports", () => {
    expect(FIELD_SCHEMAS.home_airports.parse(["sfo", "SJC", "sfo"])).toEqual(["SFO", "SJC"]);
    expect(FIELD_SCHEMAS.home_airports.safeParse(["SF"]).success).toBe(false);
  });

  it("checks birthdays", () => {
    expect(FIELD_SCHEMAS.birthday.safeParse({ month: 2, day: 29 }).success).toBe(true);
    expect(FIELD_SCHEMAS.birthday.safeParse({ month: 4, day: 31 }).success).toBe(false);
    expect(FIELD_SCHEMAS.birthday.safeParse({ month: 4, day: null }).success).toBe(false);
    expect(FIELD_SCHEMAS.birthday.safeParse({ month: null, day: null }).success).toBe(true);
  });

  it("refuses ID numbers in visa notes and empties become null", () => {
    expect(FIELD_SCHEMAS.visa_note.safeParse("Passport X12345678").success).toBe(false);
    expect(FIELD_SCHEMAS.visa_note.parse("   ")).toBeNull();
    expect(FIELD_SCHEMAS.visa_note.parse("Needs ESTA")).toBe("Needs ESTA");
  });

  it("validates phones and countries", () => {
    expect(FIELD_SCHEMAS.phone.parse("+1 (415) 555-0100")).toBe("+1 (415) 555-0100");
    expect(FIELD_SCHEMAS.phone.safeParse("call me").success).toBe(false);
    expect(FIELD_SCHEMAS.citizenship_country.parse("IN")).toBe("IN");
    expect(FIELD_SCHEMAS.citizenship_country.safeParse("XX").success).toBe(false);
  });

  it("keeps loyalty and cards to names and balances", () => {
    expect(loyaltySchema.safeParse({ program: "Delta SkyMiles", balance: 42000 }).success).toBe(true);
    expect(loyaltySchema.safeParse({ program: "Delta 9876543210", balance: 1 }).success).toBe(false);
    expect(cardSchema.safeParse("4111111111111111").success).toBe(false);
  });

  it("maps every field to a visibility tier", () => {
    expect(Object.keys(FIELD_TABLE).sort()).toEqual(Object.keys(FIELD_SCHEMAS).sort());
    expect(FIELD_TABLE.birth_year).toBe("profile_private");
    expect(FIELD_TABLE.citizenship_country).toBe("profile_details");
    expect(FIELD_TABLE.accessibility_note).toBe("profile_details");
    expect(FIELD_TABLE.pace).toBe("profiles");
  });
});

describe("completion", () => {
  it("needs a name and an airport; citizenship is only asked for international trips (D3)", () => {
    expect(isProfileComplete({ displayName: "Max", homeAirports: ["JFK"], citizenshipCountry: "US" })).toBe(true);
    expect(isProfileComplete({ displayName: "Max", homeAirports: [], citizenshipCountry: "US" })).toBe(false);
    expect(isProfileComplete({ displayName: " ", homeAirports: ["JFK"], citizenshipCountry: "US" })).toBe(false);
    expect(isProfileComplete({ displayName: "Max", homeAirports: ["JFK"], citizenshipCountry: null })).toBe(true);
  });
});

it("has country names", () => {
  expect(COUNTRIES.find((c) => c.code === "US")?.name).toBe("United States");
  expect(COUNTRIES.length).toBeGreaterThan(240);
});
