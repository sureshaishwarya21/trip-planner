/**
 * The group flight objective (PRD "The group flight objective"). Picks one
 * flight per person but scores them as a set:
 *
 *   score = wc·Σcost + wa·(latest arrival − earliest arrival) + ws·Σstops + wf·max(cost − own best)
 *
 * Everything is in the trip currency's major units so the terms compare.
 * Pure and deterministic: no I/O, no clock.
 */

export type FlightChoice = {
  id: string;
  /** Minor units in the trip currency. */
  priceMinor: number;
  /** Arrival at the destination, local wall-clock, "YYYY-MM-DDTHH:MM[:SS]". */
  arriveLocal: string;
  stops: number;
};

export type Traveler = { id: string; options: FlightChoice[] };

/** Organizer sliders, 0 to 100 each. */
export type Weights = { cost: number; together: number; fair: number };

export const PRESETS: Record<"cheapest" | "together" | "fair", Weights> = {
  cheapest: { cost: 100, together: 0, fair: 0 },
  together: { cost: 40, together: 100, fair: 20 },
  fair: { cost: 50, together: 20, fair: 100 },
};

/** How much one hour of arrival spread, one stop, and one unit of the worst gap are worth, per traveler, at full slider. */
const HOUR_VALUE = 20;
const STOP_VALUE = 30;

export type Breakdown = {
  totalMinor: number;
  spreadMinutes: number;
  stops: number;
  /** The worst gap between someone's pick and their own cheapest option, in minor units. */
  worstGapMinor: number;
  score: number;
};

export type Recommendation = {
  /** traveler id → option id. Travelers with no options are left out. */
  picks: Record<string, string>;
  breakdown: Breakdown;
  /** traveler id → their pick's gap from their own cheapest option, in minor units. */
  gaps: Record<string, number>;
};

const minutes = (local: string) => Date.parse(`${local.length === 16 ? `${local}:00` : local}Z`) / 60_000;

function coefficients(w: Weights, n: number, minorPerMajor: number) {
  const clamp = (x: number) => Math.max(0, Math.min(100, x)) / 100;
  return {
    // Per minor unit of total cost.
    c: clamp(w.cost) / minorPerMajor,
    // Per minute of spread; spread affects everyone, so it scales with the group.
    a: (clamp(w.together) * HOUR_VALUE * n) / 60,
    s: STOP_VALUE * Math.max(clamp(w.cost), 0.25),
    // Per minor unit of the worst gap; scaled by group size so one person's gap
    // can outweigh small savings spread across everyone.
    f: (clamp(w.fair) * n) / 2 / minorPerMajor,
  };
}

export function scoreSet(set: { choice: FlightChoice; best: number }[], w: Weights, minorPerMajor = 100): Breakdown {
  const k = coefficients(w, set.length, minorPerMajor);
  if (!set.length) return { totalMinor: 0, spreadMinutes: 0, stops: 0, worstGapMinor: 0, score: 0 };
  const totalMinor = set.reduce((t, x) => t + x.choice.priceMinor, 0);
  const arrivals = set.map((x) => minutes(x.choice.arriveLocal));
  const spreadMinutes = Math.max(...arrivals) - Math.min(...arrivals);
  const stops = set.reduce((t, x) => t + x.choice.stops, 0);
  const worstGapMinor = Math.max(...set.map((x) => x.choice.priceMinor - x.best));
  const score = k.c * totalMinor + k.a * spreadMinutes + k.s * stops + k.f * worstGapMinor;
  return { totalMinor, spreadMinutes, stops, worstGapMinor, score };
}

/**
 * Greedy pass anchored on arrival times, then local improvement. For each
 * candidate anchor (every option's arrival), each person takes the option
 * that's best for them near the anchor; the set with the lowest full score
 * wins, and single swaps that lower it are kept until none do. Options are
 * expected to be the top few per person (10 in practice).
 */
export function recommendFlights(travelers: Traveler[], w: Weights, minorPerMajor = 100): Recommendation | null {
  const people = travelers
    .filter((t) => t.options.length)
    .map((t) => {
      const options = [...t.options].sort((a, b) => a.priceMinor - b.priceMinor || a.id.localeCompare(b.id));
      return { id: t.id, options, best: options[0].priceMinor };
    });
  if (!people.length) return null;
  const k = coefficients(w, people.length, minorPerMajor);
  const full = (idx: number[]) => scoreSet(idx.map((j, i) => ({ choice: people[i].options[j], best: people[i].best })), w, minorPerMajor);

  const anchors = [...new Set(people.flatMap((p) => p.options.map((o) => minutes(o.arriveLocal))))].sort((a, b) => a - b);
  let bestIdx: number[] | null = null;
  let bestScore = Infinity;
  for (const anchor of anchors) {
    const idx = people.map((p) => {
      let pick = 0;
      let pickCost = Infinity;
      p.options.forEach((o, j) => {
        const own = k.c * o.priceMinor + k.s * o.stops + k.f * (o.priceMinor - p.best) + k.a * Math.abs(minutes(o.arriveLocal) - anchor);
        if (own < pickCost - 1e-9) {
          pickCost = own;
          pick = j;
        }
      });
      return pick;
    });
    const s = full(idx).score;
    if (s < bestScore - 1e-9) {
      bestScore = s;
      bestIdx = idx;
    }
  }

  // Local improvement: try every single swap; keep any that lowers the score.
  const idx = bestIdx!;
  for (let round = 0; round < 20; round++) {
    let improved = false;
    for (let i = 0; i < people.length; i++) {
      for (let j = 0; j < people[i].options.length; j++) {
        if (j === idx[i]) continue;
        const trial = [...idx];
        trial[i] = j;
        const s = full(trial).score;
        if (s < bestScore - 1e-9) {
          bestScore = s;
          idx[i] = j;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  const picks: Record<string, string> = {};
  const gaps: Record<string, number> = {};
  people.forEach((p, i) => {
    const o = p.options[idx[i]];
    picks[p.id] = o.id;
    gaps[p.id] = o.priceMinor - p.best;
  });
  return { picks, gaps, breakdown: full(idx) };
}
