import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, QuestionSetSchema, TEMPLATES, draftFromTemplates, matchOptions, mergeTailored, normalizeAnswers, tallyAnswers, templateKeys } from "@/lib/trip/questions";
import { missingSetupFields } from "@/lib/setup/fields";
import { confirmSetupSchema } from "@/lib/setup/fields";

describe("templates by trip shape", () => {
  it("cabin trip: rooming, driving, activities, arriving, bringing, must-dos (design boards)", () => {
    expect(templateKeys({ hasLodging: true, needsFlights: false, international: false })).toEqual(["rooming", "driving", "activities", "arriving", "gear", "must_dos"]);
  });
  it("flight trip: flexibility, nonstop, activities, must-dos", () => {
    expect(templateKeys({ hasLodging: false, needsFlights: true, international: false })).toEqual(["arrival_flex", "departure_flex", "nonstop", "activities", "must_dos"]);
  });
  it("international adds passport, and every set is 4 to 8 valid questions", () => {
    for (const hasLodging of [true, false])
      for (const needsFlights of [true, false])
        for (const international of [true, false]) {
          const set = draftFromTemplates({ hasLodging, needsFlights, international });
          expect(QuestionSetSchema.safeParse(set).success).toBe(true);
          expect(set.some((q) => q.key === "passport")).toBe(international);
        }
  });
  it("never asks about money, visas, or health", () => {
    const text = JSON.stringify(TEMPLATES).toLowerCase();
    for (const w of ["budget", "visa", "citizen", "health", "medical", "disab"]) expect(text).not.toContain(w);
  });
});

describe("tailoring", () => {
  const base = draftFromTemplates({ hasLodging: true, needsFlights: false, international: false });
  it("falls back to the templates when the model returns junk", () => {
    expect(mergeTailored(base, "nope")).toEqual(base);
    expect(mergeTailored(base, [{ key: "rooming", options: [] }])).toEqual(base);
  });
  it("caps the set at the maximum", () => {
    const extra = Array.from({ length: 12 }, (_, i) => ({ key: `extra_${i}`, prompt: "Q?", kind: "single", options: ["a", "b"], allow_other: true }));
    expect(mergeTailored(base, extra)).toHaveLength(MAX_QUESTIONS);
  });
});

describe("answers", () => {
  const qs = draftFromTemplates({ hasLodging: true, needsFlights: false, international: false });
  it("matches options ignoring case and punctuation", () => {
    expect(matchOptions(["Hot tub and chill", "Hiking"], ["hiking", "hot-tub and chill!", "golf"])).toEqual(["Hiking", "Hot tub and chill"]);
  });
  it("keeps one choice for single questions and drops unknown keys", () => {
    expect(normalizeAnswers(qs, { rooming: { choices: ["Own room if possible", "Couch or bunk is fine"] }, nope: { choices: ["x"] } })).toEqual({
      rooming: { choices: ["Own room if possible"] },
    });
  });
  it("keeps an 'other' answer only where allowed", () => {
    expect(normalizeAnswers(qs, { gear: { choices: [], other: "Kayak" } })).toEqual({ gear: { choices: [], other: "Kayak" } });
  });
  it("tallies counts without names", () => {
    const t = tallyAnswers(qs, [{ driving: { choices: ["Need a ride"] } }, { driving: { choices: ["Need a ride"] } }, {}]);
    const driving = t.find((q) => q.key === "driving")!;
    expect(driving.answered).toBe(2);
    expect(driving.counts.find((c) => c.option === "Need a ride")!.count).toBe(2);
  });
});

describe("what setup still needs", () => {
  it("asks the core profile, skips what's saved, then the trip's questions", () => {
    const questions = [{ key: "rooming" }, { key: "driving" }];
    expect(missingSetupFields({}, { questions })).toEqual(["display_name", "home_airports", "dietary", "pace", "paying_for", "trip:rooming", "trip:driving"]);
    expect(missingSetupFields({ display_name: "Sam", paying_for: "self", trip_answers: { rooming: { choices: ["x"] } } }, { questions, saved: { homeAirports: ["SFO"], pace: "chill", hasDietary: true } })).toEqual(["trip:driving"]);
  });
  it("requires citizenship only for international trips (D3)", () => {
    const f = { display_name: "A", home_airports: ["SFO"], dietary: [], dietary_note: "", activities: [], ski: null, citizenship_country: null, visa_note: "", budget_comfort: null, paying_for: "self", paying_for_names: [], covered_by: null };
    expect(confirmSetupSchema({ international: false }).safeParse(f).success).toBe(true);
    expect(confirmSetupSchema({ international: true }).safeParse(f).success).toBe(false);
  });
});

import { groupPreferences } from "@/lib/trip/preferences";

describe("group preferences panel", () => {
  it("counts dietary needs, airports, pace, drivers and riders, and top activities", () => {
    const qs = draftFromTemplates({ hasLodging: true, needsFlights: false, international: false });
    const p = groupPreferences(
      [
        { dietary: ["Vegetarian"], homeAirports: ["SFO", "OAK"], pace: "chill", answers: { driving: { choices: ["Driving, have room for others"] }, activities: { choices: ["Hiking", "Board games"] } } },
        { dietary: ["Vegetarian", "Nut allergy"], homeAirports: ["SFO"], pace: "packed", answers: { driving: { choices: ["Need a ride"] }, activities: { choices: ["Hiking"] } } },
        { dietary: [], homeAirports: [], pace: null, answers: {} },
      ],
      qs,
    );
    expect(p.dietary).toEqual([{ label: "Vegetarian", count: 2 }, { label: "Nut allergy", count: 1 }]);
    expect(p.noDietary).toBe(1);
    expect(p.airports[0]).toEqual({ label: "SFO", count: 2 });
    expect(p.pace).toEqual({ chill: 1, balanced: 0, packed: 1, unknown: 1 });
    expect(p.driving).toEqual({ drivers: 1, seatsOffered: 1, riders: 1, own: 0 });
    expect(p.activities[0]).toEqual({ label: "Hiking", count: 2 });
    expect(JSON.stringify(p)).not.toMatch(/Sam|Ana/);
  });
});

describe("free-text questions", () => {
  it("have no options, and keep only the person's own words", async () => {
    const { QuestionSchema, normalizeAnswers, TEMPLATES } = await import("@/lib/trip/questions");
    expect(QuestionSchema.safeParse({ key: "x", prompt: "Anything?", kind: "text", options: ["a", "b"] }).success).toBe(false);
    expect(QuestionSchema.safeParse({ key: "x", prompt: "Pick", kind: "single", options: [] }).success).toBe(false);
    const q = QuestionSchema.parse(TEMPLATES.must_dos);
    expect(normalizeAnswers([q], { must_dos: { choices: ["junk"], other: "  sunrise hike  " } })).toEqual({ must_dos: { choices: [], other: "sunrise hike" } });
    expect(normalizeAnswers([q], { must_dos: { choices: [] } })).toEqual({});
  });
});
