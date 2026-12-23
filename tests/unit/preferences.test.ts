import { describe, expect, it } from "vitest";
import { roomingKey, roomingLabel } from "@/lib/profile/options";
import { type SavedPrefs, prefsWithValues, roomingFit, usualLine } from "@/lib/profile/preferences";
import { savedSummary } from "@/lib/setup/summary";
import { TEMPLATES } from "@/lib/trip/questions";

const saved: SavedPrefs = { home_airports: ["SFO", "OAK"], dietary: [], activities: ["Hiking", "Beach"], rooming: "own" };

describe("preference memory (PR C)", () => {
  it("says reused preferences once, in one line", () => {
    expect(usualLine(["rooming"], saved)).toBe("Using your usual: own room. Tell me if that's changed.");
    expect(usualLine(["rooming", "home_airports", "dietary", "activities"], saved)).toBe(
      "Using your usual: home airports SFO and OAK; no dietary needs; into hiking and beach; own room. Tell me if anything's changed.",
    );
    expect(usualLine([], saved)).toBeNull();
  });

  it("knows which preferences have something to reuse; an unanswered dietary question isn't 'none'", () => {
    expect(prefsWithValues(saved)).toEqual(["home_airports", "dietary", "activities", "rooming"]);
    expect(prefsWithValues({ home_airports: [], dietary: null, activities: [], rooming: null })).toEqual([]);
  });

  it("fills rooming only on an exact option match, and never assumes a partner is coming", () => {
    expect(roomingFit("own", TEMPLATES.rooming)).toEqual({ fill: "Own room if possible" });
    expect(roomingFit("partner", TEMPLATES.rooming)).toEqual({ ask: "Room with my partner" });
    expect(roomingFit("share", { ...TEMPLATES.rooming, options: ["Bunk room", "Private room"] })).toEqual({ ask: "Happy to share a room" });
    expect(roomingFit("own", undefined)).toEqual({ skip: true });
    expect(roomingFit(null, TEMPLATES.rooming)).toEqual({ skip: true });
  });

  it("maps rooming labels both ways, ignoring case", () => {
    expect(roomingKey("couch or bunk is fine")).toBe("couch");
    expect(roomingKey("a hammock")).toBeNull();
    expect(roomingLabel("share")).toBe("Happy to share a room");
  });

  it("shows a saved usual rooming in the Saved line once", () => {
    expect(savedSummary({ rooming: "own" })).toBe("Saved: own room if possible");
    expect(savedSummary({ rooming: "own", trip_answers: { rooming: { choices: ["Own room if possible"] } } })).toBe("Saved: own room if possible");
  });
});
