import { describe, expect, it } from "vitest";
import { savedSummary } from "@/lib/setup/summary";
import { toTexts } from "@/lib/messaging/text";

describe("Saved line (text-first setup)", () => {
  it("describes what was just saved, in question order", () => {
    expect(
      savedSummary(
        { paying_for: "self_plus", paying_for_names: ["Rohan"], trip_answers: { activities: { choices: ["Snow tubing", "Brewery"] }, rooming: { choices: ["Couples together"] } } },
        [{ key: "rooming" }, { key: "activities" }],
      ),
    ).toBe("Saved: paying for you + Rohan · couples together · snow tubing · brewery");
    expect(savedSummary({ dietary: [] })).toBe("Saved: no dietary needs");
    expect(savedSummary({ home_airports: ["JFK", "LGA"], pace: "chill" })).toBe("Saved: flying from JFK, LGA · chill pace");
    expect(savedSummary({})).toBeNull();
  });

  it("goes under the reply in the same text, before any link", () => {
    expect(toTexts("Any dietary needs?", [{ kind: "saved", text: "Saved: chill pace" }, { kind: "link", label: "x", href: "https://a/b" }])).toEqual([
      "Any dietary needs?\nSaved: chill pace\n\nhttps://a/b",
    ]);
  });
});
