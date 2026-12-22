import { describe, expect, it } from "vitest";
import { PRESETS, recommendFlights, scoreSet, type FlightChoice, type Traveler } from "@/lib/flights/objective";

const f = (id: string, dollars: number, arrive: string, stops = 0): FlightChoice => ({ id, priceMinor: dollars * 100, arriveLocal: `2027-03-12T${arrive}`, stops });

// Three friends to the same place. Ana's cheap flight lands late at night.
const group: Traveler[] = [
  { id: "ana", options: [f("ana-late", 200, "23:30"), f("ana-noon", 650, "12:15")] },
  { id: "ben", options: [f("ben-noon", 250, "12:00"), f("ben-eve", 280, "18:00")] },
  { id: "cy", options: [f("cy-noon", 300, "12:30"), f("cy-red", 240, "06:00", 1)] },
];

describe("group flight objective", () => {
  it("cheapest overall picks each person's cheapest flight", () => {
    const r = recommendFlights(group, PRESETS.cheapest)!;
    expect(r.picks).toEqual({ ana: "ana-late", ben: "ben-noon", cy: "cy-red" });
    expect(r.breakdown.worstGapMinor).toBe(0);
    expect(r.breakdown.totalMinor).toBe(69_000);
  });

  it("land together pulls everyone to arrivals close to each other", () => {
    const r = recommendFlights(group, PRESETS.together)!;
    expect(r.picks).toEqual({ ana: "ana-noon", ben: "ben-noon", cy: "cy-noon" });
    expect(r.breakdown.spreadMinutes).toBe(30);
    expect(r.gaps.ana).toBe(45_000);
  });

  it("fair to everyone limits how much worse off any one person is", () => {
    const together = recommendFlights(group, { cost: 40, together: 100, fair: 0 })!;
    const fair = recommendFlights(group, { cost: 40, together: 100, fair: 100 })!;
    expect(together.breakdown.worstGapMinor).toBeGreaterThan(fair.breakdown.worstGapMinor);
    expect(fair.picks.ana).toBe("ana-late");
  });

  it("skips people with no options and returns null when nobody has any", () => {
    const r = recommendFlights([...group, { id: "dee", options: [] }], PRESETS.cheapest)!;
    expect(Object.keys(r.picks).sort()).toEqual(["ana", "ben", "cy"]);
    expect(recommendFlights([{ id: "dee", options: [] }], PRESETS.fair)).toBeNull();
  });

  it("is deterministic regardless of input order", () => {
    const shuffled = group.map((t) => ({ ...t, options: [...t.options].reverse() })).reverse();
    expect(recommendFlights(shuffled, PRESETS.together)!.picks).toEqual(recommendFlights(group, PRESETS.together)!.picks);
  });

  it("stays within 5% of the best possible set on random small groups", () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let trial = 0; trial < 40; trial++) {
      const travelers: Traveler[] = Array.from({ length: 4 }, (_, p) => ({
        id: `p${p}`,
        options: Array.from({ length: 4 }, (_, o) => f(`p${p}o${o}`, 150 + Math.round(rand() * 300), `${String(6 + Math.floor(rand() * 17)).padStart(2, "0")}:${rand() < 0.5 ? "00" : "30"}`, rand() < 0.3 ? 1 : 0)),
      }));
      const w = { cost: Math.round(rand() * 100), together: Math.round(rand() * 100), fair: Math.round(rand() * 100) };
      const got = recommendFlights(travelers, w)!.breakdown.score;
      const bests = travelers.map((t) => Math.min(...t.options.map((o) => o.priceMinor)));
      let brute = Infinity;
      for (let n = 0; n < 4 ** 4; n++) {
        const set = travelers.map((t, i) => ({ choice: t.options[Math.floor(n / 4 ** i) % 4], best: bests[i] }));
        brute = Math.min(brute, scoreSet(set, w).score);
      }
      expect(got).toBeLessThanOrEqual(brute * 1.05 + 1e-6);
    }
  });
});
