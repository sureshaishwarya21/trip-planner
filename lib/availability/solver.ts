/**
 * Availability solver (Wave 2): ranks date windows by how many people can
 * make them, separating hard conflicts (busy) from soft ones (maybe busy),
 * and says who's out of each window. Pure and synchronous, so it's easy to test.
 *
 * Anonymous people (PM decision, Dec 22) come in only as totals per window
 * and per day, computed by the database, so nothing here ever sees their days.
 */

export type DayStatus = "free" | "soft" | "busy";

export type NamedPerson = {
  id: string;
  name: string;
  /** ISO date to status. Days missing from the map count as free. */
  days: Record<string, DayStatus>;
  /** Reason labels by day, only for people who chose to share the reason. */
  labels?: Record<string, string>;
};

export type AnonymousTotals = { free: number; soft: number; busy: number };

export type SolverInput = {
  windowStart: string;
  windowEnd: string;
  nights: number;
  people: NamedPerson[];
  /** Anonymous people, by window start date. */
  anonymousWindows?: Record<string, AnonymousTotals>;
  /** Anonymous people, by day. */
  anonymousDays?: Record<string, AnonymousTotals>;
  /** The fewest people who must be able to make it; windows below it are left out. */
  minPeople?: number;
};

export type RankedWindow = {
  start: string;
  end: string;
  /** Free every day. */
  free: number;
  /** Free or soft every day, soft on at least one. */
  soft: number;
  /** Can make it: free plus soft. */
  canMake: number;
  total: number;
  /** Named people busy on at least one day. */
  out: { id: string; name: string; days: string[] }[];
  /** Named people with a soft conflict. */
  maybe: { id: string; name: string; days: string[] }[];
  /** Anonymous people, as counts only. */
  anonymous: AnonymousTotals;
};

export type HeatDay = {
  day: string;
  free: number;
  soft: number;
  busy: number;
  total: number;
  busyNames: string[];
  softNames: string[];
};

const DAY_MS = 86_400_000;

export function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

const ZERO: AnonymousTotals = { free: 0, soft: 0, busy: 0 };

/** Every window of `nights` nights inside the range, scored. */
export function scoreWindows(input: SolverInput): RankedWindow[] {
  const { windowStart, windowEnd, nights, people } = input;
  if (nights < 1 || windowEnd < windowStart) return [];
  const out: RankedWindow[] = [];
  for (let start = windowStart; addDays(start, nights) <= windowEnd; start = addDays(start, 1)) {
    const end = addDays(start, nights);
    const days = daysBetween(start, end);
    const w: RankedWindow = { start, end, free: 0, soft: 0, canMake: 0, total: 0, out: [], maybe: [], anonymous: input.anonymousWindows?.[start] ?? ZERO };
    for (const p of people) {
      const busyDays = days.filter((d) => p.days[d] === "busy");
      const softDays = days.filter((d) => p.days[d] === "soft");
      if (busyDays.length) w.out.push({ id: p.id, name: p.name, days: busyDays });
      else if (softDays.length) {
        w.maybe.push({ id: p.id, name: p.name, days: softDays });
        w.soft++;
      } else w.free++;
    }
    w.free += w.anonymous.free;
    w.soft += w.anonymous.soft;
    w.canMake = w.free + w.soft;
    w.total = people.length + w.anonymous.free + w.anonymous.soft + w.anonymous.busy;
    out.push(w);
  }
  return out;
}

/** Most people who can make it first, then fewest soft conflicts, then earliest. */
export function compareWindows(a: RankedWindow, b: RankedWindow): number {
  return b.canMake - a.canMake || b.free - a.free || a.start.localeCompare(b.start);
}

/**
 * The best windows, without two that overlap, so the organizer gets real
 * alternatives instead of the same weekend shifted by a day.
 */
export function topWindows(input: SolverInput, count = 3): RankedWindow[] {
  const ranked = scoreWindows(input)
    .filter((w) => w.canMake >= (input.minPeople ?? 0))
    .sort(compareWindows);
  const picked: RankedWindow[] = [];
  for (const w of ranked) {
    if (picked.length >= count) break;
    if (picked.some((p) => w.start <= p.end && p.start <= w.end)) continue;
    picked.push(w);
  }
  return picked;
}

/** Per-day counts for the heat grid, with names only for named people. */
export function heatGrid(input: SolverInput): HeatDay[] {
  return daysBetween(input.windowStart, input.windowEnd).map((day) => {
    const anon = input.anonymousDays?.[day] ?? ZERO;
    const h: HeatDay = { day, free: anon.free, soft: anon.soft, busy: anon.busy, total: input.people.length + anon.free + anon.soft + anon.busy, busyNames: [], softNames: [] };
    for (const p of input.people) {
      const s = p.days[day] ?? "free";
      h[s]++;
      if (s === "busy") h.busyNames.push(p.name);
      if (s === "soft") h.softNames.push(p.name);
    }
    return h;
  });
}

/**
 * Turns busy time into busy days. A day is busy when its busy time covers at
 * least `threshold` hours of waking time (8am to 10pm in the given UTC
 * offset), or when an all-day event covers it. Short meetings don't block a trip day.
 */
export function busyDaysFromIntervals(
  intervals: { start: string; end: string; allDay?: boolean }[],
  range: { start: string; end: string },
  opts: { utcOffsetMinutes?: number; thresholdHours?: number } = {},
): Set<string> {
  const offset = (opts.utcOffsetMinutes ?? 0) * 60_000;
  const threshold = (opts.thresholdHours ?? 4) * 3_600_000;
  const busy = new Set<string>();
  for (const day of daysBetween(range.start, range.end)) {
    const dayStart = Date.parse(`${day}T00:00:00Z`) - offset;
    const wakeStart = dayStart + 8 * 3_600_000;
    const wakeEnd = dayStart + 22 * 3_600_000;
    let covered = 0;
    const spans: [number, number][] = [];
    for (const iv of intervals) {
      const s = Date.parse(iv.start);
      const e = Date.parse(iv.end);
      if (!(e > s)) continue;
      if (iv.allDay) {
        // All-day events are date-based: [start date, end date).
        if (iv.start.slice(0, 10) <= day && day < iv.end.slice(0, 10)) covered = threshold;
        continue;
      }
      const a = Math.max(s, wakeStart);
      const b = Math.min(e, wakeEnd);
      if (b > a) spans.push([a, b]);
    }
    if (covered < threshold) {
      spans.sort((x, y) => x[0] - y[0]);
      let curS = -1;
      let curE = -1;
      for (const [a, b] of spans) {
        if (a > curE) {
          if (curE > curS) covered += curE - curS;
          curS = a;
          curE = b;
        } else curE = Math.max(curE, b);
      }
      if (curE > curS) covered += curE - curS;
    }
    if (covered >= threshold) busy.add(day);
  }
  return busy;
}
